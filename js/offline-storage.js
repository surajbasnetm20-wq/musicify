/**
 * Offline Storage - Musicify
 *
 * Handles genuine offline music storage using IndexedDB and OPFS (Origin Private File System).
 * Stores actual audio files, not just metadata or streaming URLs.
 */

class OfflineStorage {
  constructor() {
    this.dbName = 'musicify-offline';
    this.dbVersion = 2;
    this.db = null;
    this.useOPFS = false;
    this.opfsRoot = null;

    this.stores = {
      tracks: 'tracks',
      audioFiles: 'audioFiles',
      playlists: 'playlists',
      settings: 'settings',
      queue: 'queue',
      history: 'history',
      favorites: 'favorites',
      downloads: 'downloads'
    };

    this.initPromise = this._init();
  }

  async _init() {
    try {
      if ('storage' in navigator && 'getDirectory' in navigator.storage) {
        try {
          this.opfsRoot = await navigator.storage.getDirectory();
          this.useOPFS = true;
          console.log('OPFS available for offline storage');
        } catch (e) {
          console.warn('OPFS not available, falling back to IndexedDB:', e);
        }
      }

      this.db = await this._openDB();
      console.log('Offline storage initialized');
    } catch (err) {
      console.error('Failed to initialize offline storage:', err);
      throw err;
    }
  }

  _openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains(this.stores.tracks)) {
          const trackStore = db.createObjectStore(this.stores.tracks, { keyPath: 'id' });
          trackStore.createIndex('title', 'title', { unique: false });
          trackStore.createIndex('artist', 'artist', { unique: false });
          trackStore.createIndex('album', 'album', { unique: false });
          trackStore.createIndex('source', 'source', { unique: false });
          trackStore.createIndex('offline', 'offline', { unique: false });
        }

        if (!db.objectStoreNames.contains(this.stores.audioFiles)) {
          db.createObjectStore(this.stores.audioFiles, { keyPath: 'trackId' });
        }

        if (!db.objectStoreNames.contains(this.stores.playlists)) {
          const plStore = db.createObjectStore(this.stores.playlists, { keyPath: 'id' });
          plStore.createIndex('name', 'name', { unique: false });
        }

        if (!db.objectStoreNames.contains(this.stores.settings)) {
          db.createObjectStore(this.stores.settings, { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains(this.stores.queue)) {
          db.createObjectStore(this.stores.queue, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(this.stores.history)) {
          const histStore = db.createObjectStore(this.stores.history, { keyPath: 'id' });
          histStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(this.stores.favorites)) {
          const favStore = db.createObjectStore(this.stores.favorites, { keyPath: 'trackId' });
        }

        if (!db.objectStoreNames.contains(this.stores.downloads)) {
          const dlStore = db.createObjectStore(this.stores.downloads, { keyPath: 'trackId' });
          dlStore.createIndex('status', 'status', { unique: false });
        }
      };
    });
  }

  async ready() {
    await this.initPromise;
  }

  async saveTrack(track) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.tracks], 'readwrite');
      const store = tx.objectStore(this.stores.tracks);

      const trackData = {
        ...track,
        id: track.id || track.url,
        savedAt: Date.now(),
        offline: track.offline || false
      };

      const request = store.put(trackData);
      request.onsuccess = () => resolve(trackData);
      request.onerror = () => reject(request.error);
    });
  }

  async getTrack(id) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.tracks], 'readonly');
      const store = tx.objectStore(this.stores.tracks);
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getOfflineTracks() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.tracks], 'readonly');
      const store = tx.objectStore(this.stores.tracks);
      const index = store.index('offline');
      const request = index.getAll(IDBKeyRange.only(true));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllTracks() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.tracks], 'readonly');
      const store = tx.objectStore(this.stores.tracks);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteTrack(id) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.tracks], 'readwrite');
      const store = tx.objectStore(this.stores.tracks);
      const request = store.delete(id);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async saveAudioFile(trackId, audioBlob, metadata = {}) {
    await this.ready();

    if (this.useOPFS) {
      return this._saveAudioFileOPFS(trackId, audioBlob, metadata);
    } else {
      return this._saveAudioFileIndexedDB(trackId, audioBlob, metadata);
    }
  }

  async _saveAudioFileOPFS(trackId, audioBlob, metadata) {
    try {
      const fileHandle = await this.opfsRoot.getFileHandle(`${trackId}.${this._getExtension(audioBlob, metadata)}`, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(audioBlob);
      await writable.close();

      await this._saveAudioMetadata(trackId, {
        storage: 'opfs',
        fileName: `${trackId}.${this._getExtension(audioBlob, metadata)}`,
        size: audioBlob.size,
        type: audioBlob.type,
        ...metadata
      });

      return { success: true, storage: 'opfs' };
    } catch (err) {
      console.error('OPFS save failed, falling back to IndexedDB:', err);
      this.useOPFS = false;
      return this._saveAudioFileIndexedDB(trackId, audioBlob, metadata);
    }
  }

  async _saveAudioFileIndexedDB(trackId, audioBlob, metadata) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.audioFiles], 'readwrite');
      const store = tx.objectStore(this.stores.audioFiles);

      const fileData = {
        trackId,
        blob: audioBlob,
        size: audioBlob.size,
        type: audioBlob.type,
        savedAt: Date.now(),
        ...metadata
      };

      const request = store.put(fileData);
      request.onsuccess = () => resolve({ success: true, storage: 'indexeddb' });
      request.onerror = () => reject(request.error);
    });
  }

  async _saveAudioMetadata(trackId, metadata) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.audioFiles], 'readwrite');
      const store = tx.objectStore(this.stores.audioFiles);
      const getRequest = store.get(trackId);
      getRequest.onsuccess = () => {
        const existing = getRequest.result || { trackId };
        const updated = { ...existing, ...metadata };
        const putRequest = store.put(updated);
        putRequest.onsuccess = () => resolve(updated);
        putRequest.onerror = () => reject(putRequest.error);
      };
      getRequest.onerror = () => reject(getRequest.error);
    });
  }

  async getAudioFile(trackId) {
    await this.ready();

    const metadata = await this._getAudioMetadata(trackId);
    if (!metadata) return null;

    if (metadata.storage === 'opfs' && this.useOPFS) {
      return this._getAudioFileOPFS(metadata.fileName);
    } else {
      return this._getAudioFileIndexedDB(trackId);
    }
  }

  async _getAudioFileOPFS(fileName) {
    try {
      const fileHandle = await this.opfsRoot.getFileHandle(fileName);
      const file = await fileHandle.getFile();
      return URL.createObjectURL(file);
    } catch (err) {
      console.error('OPFS read failed:', err);
      return null;
    }
  }

  async _getAudioFileIndexedDB(trackId) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.audioFiles], 'readonly');
      const store = tx.objectStore(this.stores.audioFiles);
      const request = store.get(trackId);
      request.onsuccess = () => {
        const data = request.result;
        if (data && data.blob) {
          resolve(URL.createObjectURL(data.blob));
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async _getAudioMetadata(trackId) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.audioFiles], 'readonly');
      const store = tx.objectStore(this.stores.audioFiles);
      const request = store.get(trackId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteAudioFile(trackId) {
    await this.ready();

    const metadata = await this._getAudioMetadata(trackId);
    if (metadata?.storage === 'opfs' && this.useOPFS) {
      try {
        await this.opfsRoot.removeEntry(metadata.fileName);
      } catch (err) {
        console.warn('OPFS delete failed:', err);
      }
    }

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.audioFiles], 'readwrite');
      const store = tx.objectStore(this.stores.audioFiles);
      const request = store.delete(trackId);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  _getExtension(blob, metadata) {
    if (metadata.extension) return metadata.extension;
    const type = blob.type || '';
    if (type.includes('mp3') || type.includes('mpeg')) return 'mp3';
    if (type.includes('m4a') || type.includes('mp4')) return 'm4a';
    if (type.includes('aac')) return 'aac';
    if (type.includes('wav')) return 'wav';
    if (type.includes('flac')) return 'flac';
    if (type.includes('ogg')) return 'ogg';
    if (type.includes('opus')) return 'opus';
    return 'mp3';
  }

  async queueDownload(track, quality = 'high') {
    await this.ready();

    const downloadItem = {
      trackId: track.id || track.url,
      track,
      quality,
      status: 'pending',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      queuedAt: Date.now(),
      startedAt: null,
      completedAt: null,
      error: null
    };

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.downloads], 'readwrite');
      const store = tx.objectStore(this.stores.downloads);
      const request = store.put(downloadItem);
      request.onsuccess = () => resolve(downloadItem);
      request.onerror = () => reject(request.error);
    });
  }

  async getDownloadStatus(trackId) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.downloads], 'readonly');
      const store = tx.objectStore(this.stores.downloads);
      const request = store.get(trackId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllDownloads() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.downloads], 'readonly');
      const store = tx.objectStore(this.stores.downloads);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async updateDownloadProgress(trackId, progress, bytesDownloaded = 0, totalBytes = 0) {
    await this.ready();

    const item = await this.getDownloadStatus(trackId);
    if (!item) return;

    item.progress = progress;
    item.bytesDownloaded = bytesDownloaded;
    item.totalBytes = totalBytes;
    item.status = progress >= 100 ? 'completed' : 'downloading';
    if (progress >= 100) {
      item.completedAt = Date.now();
    } else if (!item.startedAt) {
      item.startedAt = Date.now();
    }

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.downloads], 'readwrite');
      const store = tx.objectStore(this.stores.downloads);
      const request = store.put(item);
      request.onsuccess = () => resolve(item);
      request.onerror = () => reject(request.error);
    });
  }

  async markDownloadFailed(trackId, error) {
    await this.ready();

    const item = await this.getDownloadStatus(trackId);
    if (!item) return;

    item.status = 'failed';
    item.error = error?.message || String(error);

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.downloads], 'readwrite');
      const store = tx.objectStore(this.stores.downloads);
      const request = store.put(item);
      request.onsuccess = () => resolve(item);
      request.onerror = () => reject(request.error);
    });
  }

  async removeDownload(trackId) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.downloads], 'readwrite');
      const store = tx.objectStore(this.stores.downloads);
      const request = store.delete(trackId);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async clearCompletedDownloads() {
    await this.ready();

    const downloads = await this.getAllDownloads();
    const completed = downloads.filter(d => d.status === 'completed' || d.status === 'failed');

    for (const dl of completed) {
      await this.removeDownload(dl.trackId);
    }

    return completed.length;
  }

  async savePlaylist(playlist) {
    await this.ready();

    const playlistData = {
      ...playlist,
      id: playlist.id || `playlist_${Date.now()}`,
      updatedAt: Date.now()
    };

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.playlists], 'readwrite');
      const store = tx.objectStore(this.stores.playlists);
      const request = store.put(playlistData);
      request.onsuccess = () => resolve(playlistData);
      request.onerror = () => reject(request.error);
    });
  }

  async getPlaylist(id) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.playlists], 'readonly');
      const store = tx.objectStore(this.stores.playlists);
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllPlaylists() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.playlists], 'readonly');
      const store = tx.objectStore(this.stores.playlists);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async deletePlaylist(id) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.playlists], 'readwrite');
      const store = tx.objectStore(this.stores.playlists);
      const request = store.delete(id);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async toggleFavorite(track) {
    await this.ready();

    const existing = await this.getFavorite(track.id || track.url);

    if (existing) {
      await this.removeFavorite(track.id || track.url);
      return { isFavorite: false };
    } else {
      await this.addFavorite(track);
      return { isFavorite: true };
    }
  }

  async addFavorite(track) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.favorites], 'readwrite');
      const store = tx.objectStore(this.stores.favorites);

      const favorite = {
        trackId: track.id || track.url,
        track,
        addedAt: Date.now()
      };

      const request = store.put(favorite);
      request.onsuccess = () => resolve(favorite);
      request.onerror = () => reject(request.error);
    });
  }

  async removeFavorite(trackId) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.favorites], 'readwrite');
      const store = tx.objectStore(this.stores.favorites);
      const request = store.delete(trackId);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async getFavorite(trackId) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.favorites], 'readonly');
      const store = tx.objectStore(this.stores.favorites);
      const request = store.get(trackId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllFavorites() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.favorites], 'readonly');
      const store = tx.objectStore(this.stores.favorites);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async addToHistory(track, position = 0) {
    await this.ready();

    const historyItem = {
      id: `hist_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      trackId: track.id || track.url,
      track,
      position,
      timestamp: Date.now()
    };

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.history], 'readwrite');
      const store = tx.objectStore(this.stores.history);
      const request = store.put(historyItem);
      request.onsuccess = () => resolve(historyItem);
      request.onerror = () => reject(request.error);
    });
  }

  async getRecentHistory(limit = 50) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.history], 'readonly');
      const store = tx.objectStore(this.stores.history);
      const index = store.index('timestamp');
      const request = index.openCursor(null, 'prev');
      const results = [];

      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor && results.length < limit) {
          results.push(cursor.value);
          cursor.continue();
        } else {
          resolve(results);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async setQueue(queue, currentIndex) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.queue], 'readwrite');
      const store = tx.objectStore(this.stores.queue);
      const queueData = {
        id: 'current',
        queue,
        currentIndex,
        savedAt: Date.now()
      };

      const request = store.put(queueData);
      request.onsuccess = () => resolve(queueData);
      request.onerror = () => reject(request.error);
    });
  }

  async getQueue() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.queue], 'readonly');
      const store = tx.objectStore(this.stores.queue);
      const request = store.get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async setSetting(key, value) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.settings], 'readwrite');
      const store = tx.objectStore(this.stores.settings);
      const request = store.put({ key, value, updatedAt: Date.now() });
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async getSetting(key, defaultValue = null) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.settings], 'readonly');
      const store = tx.objectStore(this.stores.settings);
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result?.value ?? defaultValue);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllSettings() {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([this.stores.settings], 'readonly');
      const store = tx.objectStore(this.stores.settings);
      const request = store.getAll();
      request.onsuccess = () => {
        const settings = {};
        request.result.forEach(item => {
          settings[item.key] = item.value;
        });
        resolve(settings);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getStorageInfo() {
    await this.ready();

    let indexedDBSize = 0;
    try {
      if ('storage' in navigator && 'estimate' in navigator.storage) {
        const estimate = await navigator.storage.estimate();
        indexedDBSize = estimate.usage || 0;
      }
    } catch (e) {}

    let audioCount = 0;
    let audioSize = 0;

    try {
      const tx = this.db.transaction([this.stores.audioFiles], 'readonly');
      const store = tx.objectStore(this.stores.audioFiles);
      const request = store.getAll();

      await new Promise((resolve, reject) => {
        request.onsuccess = () => {
          const files = request.result;
          audioCount = files.length;
          audioSize = files.reduce((sum, f) => sum + (f.size || 0), 0);
          resolve();
        };
        request.onerror = () => reject(request.error);
      });
    } catch (e) {}

    let opfsSize = 0;
    if (this.useOPFS) {
      try {
        const tx = this.db.transaction([this.stores.audioFiles], 'readonly');
        const store = tx.objectStore(this.stores.audioFiles);
        const request = store.getAll();

        await new Promise((resolve, reject) => {
          request.onsuccess = () => {
            const files = request.result;
            opfsSize = files.filter(f => f.storage === 'opfs').reduce((sum, f) => sum + (f.size || 0), 0);
            resolve();
          };
          request.onerror = () => reject(request.error);
        });
      } catch (e) {}
    }

    return {
      totalUsed: indexedDBSize,
      audioFilesCount: audioCount,
      audioFilesSize: audioSize,
      indexedDBSize,
      opfsSize,
      quota: navigator.storage?.estimate?.then?.()?.quota || 0
    };
  }

  async exportLibrary() {
    const [
      tracks,
      playlists,
      favorites,
      history,
      settings
    ] = await Promise.all([
      this.getAllTracks(),
      this.getAllPlaylists(),
      this.getAllFavorites(),
      this.getRecentHistory(1000),
      this.getAllSettings()
    ]);

    return {
      version: '1.0.0',
      exportedAt: Date.now(),
      tracks,
      playlists,
      favorites: favorites.map(f => f.trackId),
      history,
      settings
    };
  }

  async importLibrary(data) {
    if (!data || !data.tracks) throw new Error('Invalid import data');

    for (const track of data.tracks) {
      await this.saveTrack(track);
    }

    for (const playlist of data.playlists || []) {
      await this.savePlaylist(playlist);
    }

    for (const trackId of data.favorites || []) {
      const track = await this.getTrack(trackId);
      if (track) {
        await this.addFavorite({ trackId: track.id, track });
      }
    }

    for (const [key, value] of Object.entries(data.settings || {})) {
      await this.setSetting(key, value);
    }

    return {
      tracksImported: data.tracks?.length || 0,
      playlistsImported: data.playlists?.length || 0,
      favoritesImported: data.favorites?.length || 0
    };
  }

  async clearAll() {
    await this.ready();

    const stores = Object.values(this.stores);
    for (const storeName of stores) {
      await new Promise((resolve, reject) => {
        const tx = this.db.transaction([storeName], 'readwrite');
        const store = tx.objectStore(storeName);
        const request = store.clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  }

  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const offlineStorage = new OfflineStorage();
export default offlineStorage;