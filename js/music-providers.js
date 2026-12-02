/**
 * Music Providers - Musicify
 *
 * Modular provider architecture supporting multiple music sources:
 * - Audius (decentralized music streaming)
 * - Jamendo (independent artists)
 * - Local Files (imported music)
 * - Internet Radio
 */

class MusicProvider {
  constructor(config = {}) {
    this.id = config.id || 'unknown';
    this.name = config.name || 'Unknown Provider';
    this.enabled = config.enabled !== false;
    this.requiresAuth = config.requiresAuth || false;
    this.supportsDownload = config.supportsDownload || false;
    this.supportsStreaming = config.supportsStreaming !== false;
    this.rateLimit = config.rateLimit || { requests: 100, window: 60000 };
    this.requestCount = 0;
    this.requestWindowStart = Date.now();
  }

  async search(query, options = {}) {
    throw new Error('search() must be implemented by provider');
  }

  async getTrack(id) {
    throw new Error('getTrack() must be implemented by provider');
  }

  async getArtist(id) {
    throw new Error('getArtist() must be implemented by provider');
  }

  async getAlbum(id) {
    throw new Error('getAlbum() must be implemented by provider');
  }

  async getTrending(options = {}) {
    throw new Error('getTrending() must be implemented by provider');
  }

  async getStreamUrl(track, quality = 'high') {
    throw new Error('getStreamUrl() must be implemented by provider');
  }

  async checkAvailability() {
    return true;
  }

  async _checkRateLimit() {
    const now = Date.now();
    if (now - this.requestWindowStart > this.rateLimit.window) {
      this.requestCount = 0;
      this.requestWindowStart = now;
    }

    if (this.requestCount >= this.rateLimit.requests) {
      const waitTime = this.rateLimit.window - (now - this.requestWindowStart);
      if (waitTime > 0) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
      this.requestCount = 0;
      this.requestWindowStart = Date.now();
    }
    this.requestCount++;
  }

  _normalizeTrack(rawTrack) {
    return {
      id: rawTrack.id || rawTrack.permalink || rawTrack.url,
      title: rawTrack.title || rawTrack.name || 'Unknown Title',
      artist: rawTrack.artist?.name || rawTrack.user?.name || rawTrack.artist_name || 'Unknown Artist',
      artistId: rawTrack.artist?.id || rawTrack.user?.id,
      album: rawTrack.album?.title || rawTrack.album_title || 'Unknown Album',
      albumId: rawTrack.album?.id,
      artwork: rawTrack.artwork || rawTrack.artwork_url || rawTrack.image || null,
      duration: rawTrack.duration || rawTrack.duration_ms || 0,
      url: rawTrack.url || rawTrack.permalink_url || rawTrack.stream_url || null,
      source: this.id,
      genre: rawTrack.genre || rawTrack.tags || null,
      releaseDate: rawTrack.release_date || rawTrack.created_at || null,
      playCount: rawTrack.playback_count || rawTrack.play_count || 0,
      likeCount: rawTrack.favoritings_count || rawTrack.like_count || 0,
      downloadable: rawTrack.downloadable || false,
      downloadUrl: rawTrack.download_url || null,
      license: rawTrack.license || null,
      raw: rawTrack
    };
  }

  _handleError(err, context) {
    console.error(`[${this.id}] ${context}:`, err);
    return {
      error: true,
      message: err.message || String(err),
      provider: this.id
    };
  }
}

class AudiusProvider extends MusicProvider {
  constructor() {
    super({
      id: 'audius',
      name: 'Audius',
      enabled: true,
      supportsDownload: false,
      supportsStreaming: true,
      rateLimit: { requests: 100, window: 60000 }
    });

    this.baseUrl = 'https://api.audius.co';
    this.discoveryProvider = 'https://discoveryprovider.audius.co';
    this.contentNodes = [];
    this.selectedNode = null;
  }

  async _init() {
    if (this.selectedNode) return;

    try {
      const response = await fetch(`${this.baseUrl}/v1/metadata/nodes`);
      const data = await response.json();
      this.contentNodes = data.data || [];
      this.selectedNode = this.contentNodes[0]?.endpoint || this.discoveryProvider;
    } catch (err) {
      console.warn('Failed to fetch Audius nodes, using discovery provider');
      this.selectedNode = this.discoveryProvider;
    }
  }

  async _request(endpoint, params = {}) {
    await this._init();
    await this._checkRateLimit();

    const url = new URL(`${this.selectedNode}${endpoint}`);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.append(key, value);
      }
    });

    const response = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`Audius API error: ${response.status}`);
    }

    return response.json();
  }

  async search(query, options = {}) {
    try {
      const params = { query, limit: options.limit || 20, offset: options.offset || 0, app_name: 'Musicify' };
      const data = await this._request('/v1/tracks/search', params);
      const tracks = (data.data || []).map(t => this._normalizeAudiusTrack(t));
      return { tracks, total: tracks.length };
    } catch (err) {
      return this._handleError(err, 'search');
    }
  }

  async getTrack(id) {
    try {
      const data = await this._request(`/v1/tracks/${id}`);
      return this._normalizeAudiusTrack(data.data);
    } catch (err) {
      return this._handleError(err, 'getTrack');
    }
  }

  async getArtist(id) {
    try {
      const data = await this._request(`/v1/users/${id}`);
      return this._normalizeAudiusArtist(data.data);
    } catch (err) {
      return this._handleError(err, 'getArtist');
    }
  }

  async getAlbum(id) {
    try {
      const data = await this._request(`/v1/playlists/${id}`);
      return this._normalizeAudiusPlaylist(data.data);
    } catch (err) {
      return this._handleError(err, 'getAlbum');
    }
  }

  async getTrending(options = {}) {
    try {
      const params = { limit: options.limit || 20, offset: options.offset || 0, time: options.time || 'week', app_name: 'Musicify' };
      const data = await this._request('/v1/tracks/trending', params);
      const tracks = (data.data || []).map(t => this._normalizeAudiusTrack(t));
      return { tracks, total: tracks.length };
    } catch (err) {
      return this._handleError(err, 'getTrending');
    }
  }

  async getStreamUrl(track, quality = 'high') {
    if (!track.raw) return null;
    const trackId = track.raw.track_id || track.id;
    return `${this.selectedNode}/v1/tracks/${trackId}/stream`;
  }

  _normalizeAudiusTrack(raw) {
    const track = {
      id: raw.track_id || raw.id,
      title: raw.title,
      artist: raw.user?.name || raw.owner_name,
      artistId: raw.user?.id || raw.owner_id,
      album: raw.album?.title || 'Unknown Album',
      albumId: raw.album?.id,
      artwork: raw.artwork?.['1000x1000'] || raw.artwork?.['480x480'] || raw.artwork?.['150x150'] || null,
      duration: raw.duration,
      url: raw.permalink,
      source: this.id,
      genre: raw.genre,
      playCount: raw.play_count,
      likeCount: raw.favorite_count,
      streamUrl: raw.permalink,
      downloadable: raw.downloadable,
      downloadUrl: raw.download_url,
      license: raw.license,
      raw: raw
    };
    return track;
  }

  _normalizeAudiusArtist(raw) {
    return {
      id: raw.id,
      name: raw.name,
      handle: raw.handle,
      bio: raw.bio,
      avatar: raw.profile_picture?.['1000x1000'] || raw.profile_picture?.['480x480'] || null,
      header: raw.header_image?.['1000x1000'] || null,
      trackCount: raw.track_count,
      followerCount: raw.follower_count,
      followingCount: raw.following_count,
      location: raw.location,
      verified: raw.verified,
      socialLinks: raw.social_links,
      source: this.id
    };
  }
}

class JamendoProvider extends MusicProvider {
  constructor() {
    super({
      id: 'jamendo',
      name: 'Jamendo',
      enabled: true,
      supportsDownload: true,
      supportsStreaming: true,
      rateLimit: { requests: 100, window: 60000 }
    });

    this.baseUrl = 'https://api.jamendo.com/v3.0';
    this.clientId = 'YOUR_JAMENDO_CLIENT_ID';
  }

  async _request(endpoint, params = {}) {
    await this._checkRateLimit();

    const url = new URL(`${this.baseUrl}${endpoint}`);
    url.searchParams.append('client_id', this.clientId);
    url.searchParams.append('format', 'json');
    url.searchParams.append('limit', params.limit || 50);

    Object.entries(params).forEach(([key, value]) => {
      if (key !== 'limit' && value !== undefined && value !== null) {
        url.searchParams.append(key, value);
      }
    });

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Jamendo API error: ${response.status}`);
    }
    return response.json();
  }

  async search(query, options = {}) {
    try {
      const params = { search: query, limit: options.limit || 20, offset: options.offset || 0, include: 'musicinfo', order: 'popularity_total' };
      const data = await this._request('/tracks', params);
      const tracks = (data.results || []).map(t => this._normalizeJamendoTrack(t));
      return { tracks, total: data.headers?.total || tracks.length };
    } catch (err) {
      return this._handleError(err, 'search');
    }
  }

  async getTrack(id) {
    try {
      const params = { include: 'musicinfo' };
      const data = await this._request(`/tracks/${id}`, params);
      return this._normalizeJamendoTrack(data.results?.[0]);
    } catch (err) {
      return this._handleError(err, 'getTrack');
    }
  }

  async getArtist(id) {
    try {
      const data = await this._request(`/artists/${id}`);
      return this._normalizeJamendoArtist(data.results?.[0]);
    } catch (err) {
      return this._handleError(err, 'getArtist');
    }
  }

  async getStreamUrl(track, quality = 'high') {
    if (!track.raw) return null;
    if (track.raw.audiodownload && track.supportsDownload) {
      return track.raw.audiodownload;
    }
    const qualityMap = { low: 'mp31', normal: 'mp32', high: 'mp32', 'very-high': 'flac' };
    const q = qualityMap[quality] || 'mp32';
    return track.raw[`audio${q}`] || track.raw.audio || track.raw.audiodownload;
  }

  async getDownloadUrl(track) {
    if (!track.raw || !track.raw.audiodownload) return null;
    return track.raw.audiodownload;
  }

  _normalizeJamendoTrack(raw) {
    const track = {
      id: raw.id,
      title: raw.name,
      artist: raw.artist_name,
      artistId: raw.artist_id,
      album: raw.album_name || 'Single',
      albumId: raw.album_id,
      artwork: raw.image || raw.album_image,
      duration: raw.duration,
      playCount: raw.total_listens || raw.audience || 0,
      likeCount: raw.total_favorites || 0,
      genre: raw.tags?.split(', ').map(t => t.trim()) || [],
      mood: raw.mood?.split(', ').map(t => t.trim()) || [],
      license: raw.license_ccurl || raw.license,
      streamUrl: raw.audiodownload || raw.audio || raw.audiodownload_allowed ? raw.audiodownload : null,
      downloadable: raw.audiodownload_allowed || false,
      downloadUrl: raw.audiodownload,
      releasedAt: raw.releasedate,
      createdAt: raw.createdate,
      bpm: raw.bpm,
      currency: raw.currency,
      audioUrls: {
        mp31: raw.mp31,
        mp32: raw.mp32,
        flac: raw.flac
      }
    };
    return track;
  }

  _normalizeJamendoArtist(raw) {
    return {
      id: raw.id,
      name: raw.name,
      avatar: raw.image || null,
      description: raw.description,
      trackCount: raw.track_count,
      albumCount: raw.album_count,
      followerCount: raw.fan_count,
      location: raw.location,
      website: raw.website,
      source: this.id
    };
  }
}

class LocalFilesProvider extends MusicProvider {
  constructor() {
    super({
      id: 'local',
      name: 'Local Files',
      enabled: true,
      supportsDownload: false,
      supportsStreaming: true,
      rateLimit: { requests: 1000, window: 1000 }
    });

    this.supportedTypes = [
      'audio/mpeg', 'audio/mp3', 'audio/m4a', 'audio/aac',
      'audio/wav', 'audio/wave', 'audio/x-wav',
      'audio/flac', 'audio/ogg', 'audio/opus',
      'audio/webm', 'audio/3gpp', 'audio/amr'
    ];

    this.supportedExtensions = ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus', '.webm', '.3gp', '.amr'];
  }

  async importFiles(files) {
    const imported = [];
    for (const file of files) {
      if (!this._isSupportedFile(file)) {
        console.warn(`Unsupported file type: ${file.name}`);
        continue;
      }
      try {
        const track = await this._createTrackFromFile(file);
        imported.push(track);
      } catch (err) {
        console.error(`Failed to import ${file.name}:`, err);
      }
    }
    return imported;
  }

  _isSupportedFile(file) {
    if (this.supportedTypes.some(t => file.type === t || file.type.startsWith(t.replace('*', '')))) {
      return true;
    }
    const name = file.name.toLowerCase();
    return this.supportedExtensions.some(ext => name.endsWith(ext));
  }

  async _createTrackFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.src = url;

      audio.onloadedmetadata = () => {
        const track = this._normalizeLocalTrack(file, audio, url);
        resolve(track);
      };

      audio.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Failed to load audio metadata'));
      };

      setTimeout(() => {
        URL.revokeObjectURL(url);
        reject(new Error('Metadata load timeout'));
      }, 10000);
    });
  }

  _normalizeLocalTrack(file, audio, blobUrl) {
    const name = file.name.replace(/\.[^/.]+$/, '');
    let title = name;
    let artist = 'Unknown Artist';
    let album = 'Unknown Album';

    const parts = name.split(/\s*[-–—]\s*/);
    if (parts.length >= 2) {
      artist = parts[0].trim();
      title = parts.slice(1).join(' - ').trim();
    }

    return {
      id: `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title,
      artist,
      album,
      artwork: null,
      duration: audio.duration,
      url: blobUrl,
      source: this.id,
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type,
      importedAt: Date.now(),
      genre: null,
      playCount: 0,
      likeCount: 0,
      downloadable: true,
      offline: true,
      raw: { file }
    };
  }

  getStreamUrl(track) {
    return track.url;
  }

  getDownloadUrl(track) {
    return track.url;
  }

  revokeUrl(url) {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
}

class RadioProvider extends MusicProvider {
  constructor() {
    super({
      id: 'radio',
      name: 'Internet Radio',
      enabled: true,
      supportsDownload: false,
      supportsStreaming: true,
      rateLimit: { requests: 50, window: 60000 }
    });

    this.stations = [
      {
        id: 'somafm-groove',
        name: 'SomaFM - Groove Salad',
        description: 'A nicely chilled plate of ambient/downtempo beats',
        genre: ['ambient', 'downtempo', 'chillout'],
        artwork: 'https://somafm.com/logos/groovesalad-512.jpg',
        streamUrl: 'https://ice1.somafm.com/groovesalad-128-mp3',
        source: 'somafm'
      },
      {
        id: 'somafm-drone',
        name: 'SomaFM - Drone Zone',
        description: 'Atmospheric ambient space music',
        genre: ['ambient', 'drone', 'spacemusic'],
        artwork: 'https://somafm.com/logos/dronezone-512.jpg',
        streamUrl: 'https://ice1.somafm.com/dronezone-128-mp3',
        source: 'somafm'
      },
      {
        id: 'somafm-lush',
        name: 'SomaFM - Lush',
        description: 'Female vocals with an electronic bent',
        genre: ['electronic', 'vocals', 'chill'],
        artwork: 'https://somafm.com/logos/lush-512.jpg',
        streamUrl: 'https://ice1.somafm.com/lush-128-mp3',
        source: 'somafm'
      },
      {
        id: 'somafm-defcon',
        name: 'SomaFM - DEF CON Radio',
        description: 'Hacker music from the DEF CON conference',
        genre: ['electronic', 'techno', 'hacker'],
        artwork: 'https://somafm.com/logos/defcon-512.jpg',
        streamUrl: 'https://ice1.somafm.com/defcon-128-mp3',
        source: 'somafm'
      },
      {
        id: 'somafm-indiepop',
        name: 'SomaFM - Indie Pop Rocks!',
        description: 'Indie pop/rock from around the world',
        genre: ['indie', 'pop', 'rock'],
        artwork: 'https://somafm.com/logos/indiepop-512.jpg',
        streamUrl: 'https://ice1.somafm.com/indiepop-128-mp3',
        source: 'somafm'
      },
      {
        id: 'radio-paradise-main',
        name: 'Radio Paradise - Main Mix',
        description: 'Eclectic mix of rock, electronic, world, and more',
        genre: ['eclectic', 'rock', 'electronic', 'world'],
        artwork: 'https://radioparadise.com/assets/rp_logo_512.png',
        streamUrl: 'https://stream.radioparadise.com/rock-128',
        source: 'radioparadise'
      },
      {
        id: 'radio-paradise-mellow',
        name: 'Radio Paradise - Mellow Mix',
        description: 'Mellow, acoustic, and atmospheric tracks',
        genre: ['mellow', 'acoustic', 'ambient'],
        artwork: 'https://radioparadise.com/assets/rp_logo_512.png',
        streamUrl: 'https://stream.radioparadise.com/mellow-128',
        source: 'radioparadise'
      }
    ];
  }

  async search(query, options = {}) {
    const queryLower = query.toLowerCase();
    const results = this.stations.filter(s =>
      s.name.toLowerCase().includes(queryLower) ||
      s.description.toLowerCase().includes(queryLower) ||
      s.genre.some(g => g.toLowerCase().includes(queryLower))
    );
    return {
      tracks: results.slice(0, options.limit || 20).map(s => this._normalizeStation(s)),
      total: results.length
    };
  }

  async getTrack(id) {
    const station = this.stations.find(s => s.id === id);
    return station ? this._normalizeStation(station) : null;
  }

  async getTrending(options = {}) {
    return {
      tracks: this.stations.slice(0, options.limit || 20).map(s => this._normalizeStation(s)),
      total: this.stations.length
    };
  }

  async getStreamUrl(track) {
    return track.raw?.streamUrl || null;
  }

  _normalizeStation(station) {
    return {
      id: station.id,
      title: station.name,
      artist: station.description,
      album: 'Internet Radio',
      artwork: station.artwork,
      duration: 0,
      url: station.streamUrl,
      source: this.id,
      genre: station.genre,
      isLive: true,
      playCount: 0,
      likeCount: 0,
      downloadable: false,
      raw: station
    };
  }
}

class ProviderManager {
  constructor() {
    this.providers = new Map();
    this.searchCache = new Map();
    this.cacheTimeout = 5 * 60 * 1000;
  }

  register(provider) {
    if (provider.enabled) {
      this.providers.set(provider.id, provider);
      console.log(`Registered provider: ${provider.name} (${provider.id})`);
    }
  }

  get(id) {
    return this.providers.get(id);
  }

  getAll() {
    return Array.from(this.providers.values());
  }

  async searchAll(query, options = {}) {
    const cacheKey = `search:${query}:${JSON.stringify(options)}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return cached.data;
    }

    const providers = this.getAll().filter(p => p.supportsStreaming);
    const results = [];

    const searches = providers.map(async (provider) => {
      try {
        const result = await provider.search(query, options);
        if (result.tracks && result.tracks.length > 0) {
          return result.tracks.map(t => ({ ...t, provider: provider.id }));
        }
      } catch (err) {
        console.error(`Search failed for ${provider.id}:`, err);
      }
      return [];
    });

    const allTracks = (await Promise.all(searches)).flat();

    const seen = new Set();
    const uniqueTracks = allTracks.filter(track => {
      const key = `${track.title.toLowerCase()}|${track.artist.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    uniqueTracks.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));

    const finalResult = {
      tracks: uniqueTracks.slice(0, options.limit || 50),
      total: uniqueTracks.length
    };

    this.searchCache.set(cacheKey, { data: finalResult, timestamp: Date.now() });
    return finalResult;
  }

  async getTrendingAll(options = {}) {
    const providers = this.getAll().filter(p => p.supportsStreaming);
    const results = [];

    const searches = providers.map(async (provider) => {
      try {
        const result = await provider.getTrending(options);
        if (result.tracks && result.tracks.length > 0) {
          return result.tracks.map(t => ({ ...t, provider: provider.id }));
        }
      } catch (err) {
        console.error(`Trending failed for ${provider.id}:`, err);
      }
      return [];
    });

    const allTracks = (await Promise.all(searches)).flat();
    allTracks.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));

    return {
      tracks: allTracks.slice(0, options.limit || 50),
      total: allTracks.length
    };
  }

  async getCharts(options = {}) {
    const providers = this.getAll().filter(p => p.supportsStreaming);
    const results = [];

    for (const provider of providers) {
      try {
        if (typeof provider.getCharts === 'function') {
          const result = await provider.getCharts(options);
          if (result.tracks && result.tracks.length > 0) {
            results.push(...result.tracks.map(t => ({ ...t, provider: provider.id })));
          }
        }
      } catch (err) {
        console.error(`Charts failed for ${provider.id}:`, err);
      }
    }

    results.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));

    return {
      tracks: results.slice(0, options.limit || 50),
      total: results.length
    };
  }

  async getStreamUrl(track, quality = 'high') {
    const provider = this.get(track.provider || track.source);
    if (!provider) return track.url;

    try {
      return await provider.getStreamUrl(track, quality);
    } catch (err) {
      console.error(`Stream URL failed for ${provider.id}:`, err);
      return track.url;
    }
  }

  async getDownloadUrl(track) {
    const provider = this.get(track.provider || track.source);
    if (!provider || !provider.supportsDownload) return null;

    try {
      if (typeof provider.getDownloadUrl === 'function') {
        return await provider.getDownloadUrl(track);
      }
    } catch (err) {
      console.error(`Download URL failed for ${provider.id}:`, err);
    }
    return null;
  }

  async checkAllProviders() {
    const results = {};
    for (const [id, provider] of this.providers) {
      try {
        results[id] = await provider.checkAvailability();
      } catch (err) {
        results[id] = false;
      }
    }
    return results;
  }

  clearCache() {
    this.searchCache.clear();
  }
}

export const providerManager = new ProviderManager();
export const audiusProvider = new AudiusProvider();
export const jamendoProvider = new JamendoProvider();
export const localFilesProvider = new LocalFilesProvider();
export const radioProvider = new RadioProvider();

providerManager.register(audiusProvider);
providerManager.register(jamendoProvider);
providerManager.register(localFilesProvider);
providerManager.register(radioProvider);

export default providerManager;